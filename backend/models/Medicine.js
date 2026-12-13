const mongoose = require('mongoose');

/**
 * DESIGN CHOICE (Transactional Inventory Collection):
 * `medicines` holds pharmacy stock levels separately from `medicalRecords` and
 * `invoices`. When dispensing a prescription, a MongoDB multi-document ACID
 * transaction atomically decrements `stock` (guarded by `stock >= quantity`) and
 * appends a priced snapshot line item to the patient's `Invoice`, guaranteeing
 * inventory and billing stay strictly consistent even on failures/concurrency.
 */
const medicineSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Medicine name is required'],
      unique: true,
      trim: true,
      maxlength: [120, 'Medicine name cannot exceed 120 characters'],
    },
    genericName: {
      type: String,
      trim: true,
      maxlength: [120, 'Generic name cannot exceed 120 characters'],
    },
    category: {
      type: String,
      trim: true,
      maxlength: [60, 'Category cannot exceed 60 characters'],
    },
    unit: {
      type: String,
      trim: true,
      default: 'tablet',
      maxlength: [30, 'Unit cannot exceed 30 characters'],
    },
    stock: {
      type: Number,
      required: [true, 'Stock quantity is required'],
      min: [0, 'Stock cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Stock must be a whole integer',
      },
    },
    price: {
      type: Number,
      required: [true, 'Unit price is required'],
      min: [0, 'Price cannot be negative'],
    },
    expiryDate: {
      type: Date,
      required: [true, 'Expiry date is required'],
    },
    reorderLevel: {
      type: Number,
      required: true,
      default: 10,
      min: [0, 'Reorder level cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'Reorder level must be a whole integer',
      },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    collection: 'medicines',
  }
);

// Indexes for low-stock alerts and expiry monitoring
medicineSchema.index({ stock: 1, reorderLevel: 1 });
medicineSchema.index({ expiryDate: 1 });

module.exports = mongoose.model('Medicine', medicineSchema);

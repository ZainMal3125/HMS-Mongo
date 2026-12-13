const mongoose = require('mongoose');

const LINE_ITEM_TYPES = ['consultation', 'medicine', 'lab', 'procedure'];
const INVOICE_STATUSES = ['unpaid', 'partial', 'paid'];
const PAYMENT_METHODS = ['cash', 'card', 'bank_transfer', 'insurance', null];

/**
 * DESIGN CHOICE (Price Snapshot Pattern in Embedded Line Items):
 * Each line item stores `unitPrice` and `subtotal` captured at billing time rather
 * than joining live prices from `doctors.fee` or `medicines.price`. Historical
 * financial records remain immutable even when catalog prices or fees change later.
 */
const lineItemSchema = new mongoose.Schema(
  {
    itemType: {
      type: String,
      required: [true, 'Line item type is required'],
      enum: {
        values: LINE_ITEM_TYPES,
        message: 'Item type must be consultation, medicine, lab, or procedure',
      },
    },
    referenceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    description: {
      type: String,
      required: [true, 'Line item description is required'],
      trim: true,
      maxlength: [200, 'Description cannot exceed 200 characters'],
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [1, 'Quantity must be at least 1'],
      validate: {
        validator: Number.isInteger,
        message: 'Quantity must be a whole integer',
      },
    },
    unitPrice: {
      type: Number,
      required: [true, 'Unit price is required'],
      min: [0, 'Unit price cannot be negative'],
    },
    subtotal: {
      type: Number,
      required: true,
      min: [0, 'Subtotal cannot be negative'],
    },
  },
  { _id: false }
);

/**
 * DESIGN CHOICE (Referencing + Atomic Multi-Document Transaction Target):
 * References `patientId` and `appointmentId` (used by `$lookup` pipelines via
 * `appointments -> doctors -> departments` for revenue per department).
 * During pharmacy dispensing, `invoices` is updated atomically inside an Atlas
 * ACID transaction alongside `medicines` stock decrement.
 */
const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: {
      type: String,
      required: [true, 'Invoice number is required'],
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: [30, 'Invoice number cannot exceed 30 characters'],
    },
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: [true, 'Patient reference is required'],
    },
    appointmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Appointment',
      required: [true, 'Appointment reference is required'],
      unique: true,
    },
    lineItems: {
      type: [lineItemSchema],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'Invoice must contain at least one line item',
      },
    },
    total: {
      type: Number,
      required: true,
      min: [0, 'Invoice total cannot be negative'],
    },
    amountPaid: {
      type: Number,
      default: 0,
      min: [0, 'Amount paid cannot be negative'],
      validate: {
        validator: function (val) {
          return val <= this.total;
        },
        message: 'Amount paid cannot exceed invoice total',
      },
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: INVOICE_STATUSES,
        message: 'Status must be unpaid, partial, or paid',
      },
      default: 'unpaid',
    },
    paymentMethod: {
      type: String,
      enum: {
        values: PAYMENT_METHODS,
        message: 'Invalid payment method',
      },
      default: null,
    },
    paidAt: {
      type: Date,
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'invoices',
  }
);

// Derive line item subtotals and invoice total deterministically before validation
invoiceSchema.pre('validate', function () {
  if (Array.isArray(this.lineItems)) {
    let sum = 0;
    for (const item of this.lineItems) {
      if (typeof item.quantity === 'number' && typeof item.unitPrice === 'number') {
        item.subtotal = Number((item.quantity * item.unitPrice).toFixed(2));
        sum += item.subtotal;
      }
    }
    this.total = Number(sum.toFixed(2));
  }
});

// Indexes for patient billing history, patient+status filtering, and unpaid/paid revenue analytics
invoiceSchema.index({ patientId: 1, createdAt: -1 });
invoiceSchema.index({ patientId: 1, status: 1, createdAt: -1 });
invoiceSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Invoice', invoiceSchema);
module.exports.LINE_ITEM_TYPES = LINE_ITEM_TYPES;
module.exports.INVOICE_STATUSES = INVOICE_STATUSES;
module.exports.PAYMENT_METHODS = PAYMENT_METHODS;

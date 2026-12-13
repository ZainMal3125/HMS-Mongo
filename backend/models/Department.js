const mongoose = require('mongoose');

/**
 * DESIGN CHOICE (Lookup Collection):
 * `departments` is a small, low-cardinality master lookup collection referenced
 * by `doctors.departmentId`. Storing departments separately instead of repeating
 * department metadata inside every doctor document keeps updates atomic and
 * provides a clean anchor for `$lookup` revenue-per-department aggregations.
 */
const departmentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Department name is required'],
      unique: true,
      trim: true,
      maxlength: [80, 'Department name cannot exceed 80 characters'],
    },
    code: {
      type: String,
      required: [true, 'Department code is required'],
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: [15, 'Department code cannot exceed 15 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    floor: {
      type: String,
      trim: true,
      maxlength: [20, 'Floor label cannot exceed 20 characters'],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    collection: 'departments',
  }
);

// `name` and `code` unique indexes are declared on the schema paths.
departmentSchema.index({ isActive: 1, name: 1 });

module.exports = mongoose.model('Department', departmentSchema);

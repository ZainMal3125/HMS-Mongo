/**
 * MongoDB Native $jsonSchema Validators for all 8 HMS collections.
 *
 * Why validate at the DB level when Mongoose already validates in Node.js?
 * - Mongoose schemas only guard writes going through Mongoose document `.save()` / `.create()`.
 * - Direct writes via `mongosh`, Atlas Data Explorer, BI/ETL jobs, or other microservices
 *   bypass Mongoose entirely.
 * - Even inside Mongoose, `updateOne`, `findOneAndUpdate` (without `runValidators`), `bulkWrite`,
 *   and raw driver calls can skip application hooks and validators.
 * - Enforcing `$jsonSchema` inside MongoDB (`validationLevel: 'strict'`, `validationAction: 'error'`)
 *   guarantees required fields, types, enums, bounds, and patterns at the storage engine boundary.
 *
 * Note on numeric bsonTypes:
 * `bsonType: 'number'` matches all BSON numeric types (int, long, double, decimal),
 * preventing driver serialization mismatches between JS integers and doubles.
 * Integer-only constraints additionally use `multipleOf: 1`.
 */

const VALIDATION_LEVEL = 'strict';
const VALIDATION_ACTION = 'error';

const TIME_24H_PATTERN = '^([01]\\d|2[0-3]):[0-5]\\d$';

const schemaValidators = {
  users: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        // Core auth identity and RBAC role are mandatory on every user account
        required: ['email', 'passwordHash', 'role', 'isActive'],
        properties: {
          email: {
            bsonType: 'string',
            // Enforce lowercase, non-whitespace email format matching User model regex
            pattern: '^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$',
            maxLength: 254,
            description: 'Unique login email address',
          },
          passwordHash: {
            bsonType: 'string',
            // Prevent storing empty or unhashed short strings in passwordHash
            minLength: 20,
            description: 'Bcrypt-hashed password digest',
          },
          role: {
            bsonType: 'string',
            // Strictly restrict to the 4 HMS RBAC roles
            enum: ['admin', 'receptionist', 'doctor', 'patient'],
            description: 'Authorization role',
          },
          fullName: {
            bsonType: ['string', 'null'],
            // Bounds display name length to prevent oversized profile strings
            maxLength: 100,
          },
          phone: {
            bsonType: ['string', 'null'],
            maxLength: 25,
          },
          isActive: {
            bsonType: 'bool',
            description: 'Allows soft-deactivation without deleting audit history',
          },
          refId: {
            bsonType: ['objectId', 'null'],
            description: 'Polymorphic reference to Doctor or Patient profile (null for admin/receptionist)',
          },
          refModel: {
            bsonType: ['string', 'null'],
            // Align polymorphic target collection with User.refPath
            enum: ['Doctor', 'Patient', null],
          },
          lastLoginAt: {
            bsonType: ['date', 'null'],
          },
          createdAt: { bsonType: 'date' },
          updatedAt: { bsonType: 'date' },
        },
      },
    },
    validationLevel: VALIDATION_LEVEL,
    validationAction: VALIDATION_ACTION,
  },

  departments: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        // Name and unique uppercase code are required for department lookup & $lookup analytics
        required: ['name', 'code', 'isActive'],
        properties: {
          name: {
            bsonType: 'string',
            minLength: 1,
            maxLength: 80,
          },
          code: {
            bsonType: 'string',
            // Enforce uppercase alphanumeric/hyphen/underscore department codes
            pattern: '^[A-Z0-9_-]{2,15}$',
            maxLength: 15,
          },
          description: {
            bsonType: ['string', 'null'],
            maxLength: 500,
          },
          floor: {
            bsonType: ['string', 'null'],
            maxLength: 20,
          },
          isActive: {
            bsonType: 'bool',
          },
          createdAt: { bsonType: 'date' },
          updatedAt: { bsonType: 'date' },
        },
      },
    },
    validationLevel: VALIDATION_LEVEL,
    validationAction: VALIDATION_ACTION,
  },

  doctors: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        // Every doctor must link to a User login, a Department, identity, license, and fee
        required: [
          'userId',
          'departmentId',
          'firstName',
          'lastName',
          'specialization',
          'licenseNumber',
          'fee',
          'isAvailable',
        ],
        properties: {
          userId: {
            bsonType: 'objectId',
            description: '1:1 link to users._id',
          },
          departmentId: {
            bsonType: 'objectId',
            description: 'Foreign key to departments._id',
          },
          firstName: {
            bsonType: 'string',
            minLength: 1,
            maxLength: 60,
          },
          lastName: {
            bsonType: 'string',
            minLength: 1,
            maxLength: 60,
          },
          specialization: {
            bsonType: 'string',
            minLength: 1,
            maxLength: 100,
          },
          licenseNumber: {
            bsonType: 'string',
            // Uppercase medical license identifier
            pattern: '^[A-Z0-9-]{3,40}$',
            maxLength: 40,
          },
          phone: {
            bsonType: ['string', 'null'],
            maxLength: 25,
          },
          fee: {
            bsonType: 'number',
            // Consultation fees cannot be negative
            minimum: 0,
          },
          weeklySchedule: {
            bsonType: 'array',
            // Bounded embedded array: at most 14 shift windows per week
            maxItems: 14,
            items: {
              bsonType: 'object',
              required: ['day', 'start', 'end', 'slotMinutes'],
              properties: {
                day: {
                  bsonType: 'string',
                  enum: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
                },
                start: {
                  bsonType: 'string',
                  // 24-hour HH:mm format required for deterministic slot generation
                  pattern: TIME_24H_PATTERN,
                },
                end: {
                  bsonType: 'string',
                  pattern: TIME_24H_PATTERN,
                },
                slotMinutes: {
                  bsonType: 'number',
                  multipleOf: 1,
                  // Enforce practical clinical slot durations (5 to 120 mins)
                  minimum: 5,
                  maximum: 120,
                },
              },
            },
          },
          isAvailable: {
            bsonType: 'bool',
          },
          isActive: {
            bsonType: 'bool',
          },
          createdAt: { bsonType: 'date' },
          updatedAt: { bsonType: 'date' },
        },
      },
    },
    validationLevel: VALIDATION_LEVEL,
    validationAction: VALIDATION_ACTION,
  },

  patients: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        // Enforce core clinical demographics, unique MRN, and emergency contact
        required: [
          'userId',
          'mrn',
          'firstName',
          'lastName',
          'dob',
          'gender',
          'phone',
          'emergencyContact',
        ],
        properties: {
          userId: {
            bsonType: 'objectId',
            description: '1:1 link to users._id',
          },
          mrn: {
            bsonType: 'string',
            // Medical Record Number must be uppercase alphanumeric with hyphens
            pattern: '^[A-Z0-9-]{3,30}$',
            maxLength: 30,
          },
          firstName: {
            bsonType: 'string',
            minLength: 1,
            maxLength: 60,
          },
          lastName: {
            bsonType: 'string',
            minLength: 1,
            maxLength: 60,
          },
          dob: {
            bsonType: 'date',
            description: 'Patient date of birth',
          },
          gender: {
            bsonType: 'string',
            enum: ['Male', 'Female', 'Other'],
          },
          bloodGroup: {
            bsonType: 'string',
            enum: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'Unknown'],
          },
          phone: {
            bsonType: 'string',
            minLength: 5,
            maxLength: 25,
          },
          allergies: {
            bsonType: 'array',
            // Cap embedded array to stay well clear of 16MB document growth
            maxItems: 50,
            items: {
              bsonType: 'string',
              minLength: 1,
              maxLength: 80,
            },
          },
          emergencyContact: {
            bsonType: 'object',
            required: ['name', 'relationship', 'phone'],
            properties: {
              name: {
                bsonType: 'string',
                minLength: 1,
                maxLength: 100,
              },
              relationship: {
                bsonType: 'string',
                minLength: 1,
                maxLength: 40,
              },
              phone: {
                bsonType: 'string',
                minLength: 5,
                maxLength: 25,
              },
            },
          },
          address: {
            bsonType: 'object',
            properties: {
              street: { bsonType: ['string', 'null'], maxLength: 150 },
              city: { bsonType: ['string', 'null'], maxLength: 80 },
              state: { bsonType: ['string', 'null'], maxLength: 80 },
              postalCode: { bsonType: ['string', 'null'], maxLength: 20 },
              country: { bsonType: ['string', 'null'], maxLength: 60 },
            },
          },
          createdAt: { bsonType: 'date' },
          updatedAt: { bsonType: 'date' },
        },
      },
    },
    validationLevel: VALIDATION_LEVEL,
    validationAction: VALIDATION_ACTION,
  },

  appointments: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        // Every appointment requires patient, doctor, normalized date, HH:mm slot, reason, and status
        required: ['patientId', 'doctorId', 'date', 'timeSlot', 'reason', 'status'],
        properties: {
          patientId: {
            bsonType: 'objectId',
          },
          doctorId: {
            bsonType: 'objectId',
          },
          date: {
            bsonType: 'date',
            description: 'UTC midnight appointment date',
          },
          timeSlot: {
            bsonType: 'string',
            // Ensures consistent HH:mm string keys for the partial unique double-booking index
            pattern: TIME_24H_PATTERN,
          },
          reason: {
            bsonType: 'string',
            minLength: 1,
            maxLength: 500,
          },
          status: {
            bsonType: 'string',
            enum: ['requested', 'confirmed', 'completed', 'cancelled'],
          },
          notes: {
            bsonType: ['string', 'null'],
            maxLength: 1000,
          },
          cancelledBy: {
            bsonType: ['objectId', 'null'],
          },
          cancelReason: {
            bsonType: ['string', 'null'],
            maxLength: 300,
          },
          createdAt: { bsonType: 'date' },
          updatedAt: { bsonType: 'date' },
        },
      },
    },
    validationLevel: VALIDATION_LEVEL,
    validationAction: VALIDATION_ACTION,
  },

  medicalRecords: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        // Every clinical encounter must link to patient, doctor, appointment, visitDate, and diagnosis
        required: ['patientId', 'doctorId', 'appointmentId', 'visitDate', 'diagnosis'],
        properties: {
          patientId: { bsonType: 'objectId' },
          doctorId: { bsonType: 'objectId' },
          appointmentId: { bsonType: 'objectId' },
          visitDate: { bsonType: 'date' },
          chiefComplaint: {
            bsonType: ['string', 'null'],
            maxLength: 500,
          },
          diagnosis: {
            bsonType: 'string',
            minLength: 1,
            maxLength: 500,
          },
          diagnosisCode: {
            bsonType: ['string', 'null'],
            // ICD-10 style uppercase alphanumeric/dot/hyphen code
            pattern: '^[A-Z0-9.-]{1,20}$',
            maxLength: 20,
          },
          vitals: {
            bsonType: 'object',
            properties: {
              bloodPressure: {
                bsonType: ['string', 'null'],
                // Standard systolic/diastolic reading e.g. 120/80
                pattern: '^\\d{2,3}/\\d{2,3}$',
                maxLength: 20,
              },
              heartRate: {
                bsonType: ['number', 'null'],
                // Physiological heart rate bounds (bpm)
                minimum: 20,
                maximum: 300,
              },
              temperatureC: {
                bsonType: ['number', 'null'],
                // Physiological body temperature bounds (Celsius)
                minimum: 30,
                maximum: 45,
              },
              weightKg: {
                bsonType: ['number', 'null'],
                // Physiological patient weight bounds (kg)
                minimum: 0.5,
                maximum: 500,
              },
            },
          },
          prescriptions: {
            bsonType: 'array',
            // Cap embedded array to 30 medications per encounter
            maxItems: 30,
            items: {
              bsonType: 'object',
              required: ['medicineName', 'dosage', 'frequency', 'durationDays'],
              properties: {
                medicineId: { bsonType: ['objectId', 'null'] },
                medicineName: { bsonType: 'string', minLength: 1, maxLength: 120 },
                dosage: { bsonType: 'string', minLength: 1, maxLength: 60 },
                frequency: { bsonType: 'string', minLength: 1, maxLength: 60 },
                durationDays: {
                  bsonType: 'number',
                  multipleOf: 1,
                  minimum: 1,
                  maximum: 365,
                },
                instructions: { bsonType: ['string', 'null'], maxLength: 250 },
              },
            },
          },
          labOrders: {
            bsonType: 'array',
            // Cap embedded array to 25 lab orders per encounter
            maxItems: 25,
            items: {
              bsonType: 'object',
              required: ['testName'],
              properties: {
                testName: { bsonType: 'string', minLength: 1, maxLength: 120 },
                priority: {
                  bsonType: 'string',
                  enum: ['routine', 'urgent', 'stat'],
                },
                status: {
                  bsonType: 'string',
                  enum: ['ordered', 'completed', 'cancelled'],
                },
                resultSummary: { bsonType: ['string', 'null'], maxLength: 500 },
                orderedAt: { bsonType: 'date' },
              },
            },
          },
          followUpDate: {
            bsonType: ['date', 'null'],
          },
          notes: {
            bsonType: ['string', 'null'],
            maxLength: 2000,
          },
          createdAt: { bsonType: 'date' },
          updatedAt: { bsonType: 'date' },
        },
      },
    },
    validationLevel: VALIDATION_LEVEL,
    validationAction: VALIDATION_ACTION,
  },

  invoices: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        // Enforce billing identity, references, at least 1 line item, total, and payment status
        required: ['invoiceNumber', 'patientId', 'appointmentId', 'lineItems', 'total', 'status'],
        properties: {
          invoiceNumber: {
            bsonType: 'string',
            pattern: '^[A-Z0-9-]{3,30}$',
            maxLength: 30,
          },
          patientId: { bsonType: 'objectId' },
          appointmentId: { bsonType: 'objectId' },
          lineItems: {
            bsonType: 'array',
            // Every invoice must itemize at least one billable charge
            minItems: 1,
            items: {
              bsonType: 'object',
              required: ['itemType', 'description', 'quantity', 'unitPrice', 'subtotal'],
              properties: {
                itemType: {
                  bsonType: 'string',
                  enum: ['consultation', 'medicine', 'lab', 'procedure'],
                },
                referenceId: { bsonType: ['objectId', 'null'] },
                description: { bsonType: 'string', minLength: 1, maxLength: 200 },
                quantity: {
                  bsonType: 'number',
                  multipleOf: 1,
                  // Quantities must be positive whole integers
                  minimum: 1,
                },
                unitPrice: {
                  bsonType: 'number',
                  minimum: 0,
                },
                subtotal: {
                  bsonType: 'number',
                  minimum: 0,
                },
              },
            },
          },
          total: {
            bsonType: 'number',
            minimum: 0,
          },
          amountPaid: {
            bsonType: 'number',
            minimum: 0,
          },
          status: {
            bsonType: 'string',
            enum: ['unpaid', 'partial', 'paid'],
          },
          paymentMethod: {
            bsonType: ['string', 'null'],
            enum: ['cash', 'card', 'bank_transfer', 'insurance', null],
          },
          paidAt: {
            bsonType: ['date', 'null'],
          },
          createdBy: {
            bsonType: ['objectId', 'null'],
          },
          createdAt: { bsonType: 'date' },
          updatedAt: { bsonType: 'date' },
        },
      },
    },
    validationLevel: VALIDATION_LEVEL,
    validationAction: VALIDATION_ACTION,
  },

  medicines: {
    validator: {
      $jsonSchema: {
        bsonType: 'object',
        // Inventory items require name, integer stock, unit price, expiryDate, and reorderLevel
        required: ['name', 'stock', 'price', 'expiryDate', 'reorderLevel', 'isActive'],
        properties: {
          name: {
            bsonType: 'string',
            minLength: 1,
            maxLength: 120,
          },
          genericName: {
            bsonType: ['string', 'null'],
            maxLength: 120,
          },
          category: {
            bsonType: ['string', 'null'],
            maxLength: 60,
          },
          unit: {
            bsonType: 'string',
            minLength: 1,
            maxLength: 30,
          },
          stock: {
            bsonType: 'number',
            multipleOf: 1,
            // Prevent negative stock even under concurrent dispensing
            minimum: 0,
          },
          price: {
            bsonType: 'number',
            minimum: 0,
          },
          expiryDate: {
            bsonType: 'date',
          },
          reorderLevel: {
            bsonType: 'number',
            multipleOf: 1,
            minimum: 0,
          },
          isActive: {
            bsonType: 'bool',
          },
          createdAt: { bsonType: 'date' },
          updatedAt: { bsonType: 'date' },
        },
      },
    },
    validationLevel: VALIDATION_LEVEL,
    validationAction: VALIDATION_ACTION,
  },
};

module.exports = schemaValidators;

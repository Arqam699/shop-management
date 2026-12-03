const mongoose = require('mongoose');

const customerSchema = new mongoose.Schema(
  {
    shopId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Shop',
      required: true,
      index: true,
    },

    customerId: {
      type: String,
    },

    // Manually managed customer risk flag; never derived from payment history.
    isDefaulter: {
      type: Boolean,
      default: false,
    },
    defaulterReason: {
      type: String,
      trim: true,
      default: '',
    },
    defaulterMarkedAt: {
      type: Date,
      default: null,
    },

    // ==========================================
    // CUSTOMER BASIC INFORMATION
    // ==========================================
    fullName: {
      type: String,
      required: true,
      trim: true,
    },

    fatherName: {
      type: String,
      required: true,
      trim: true,
    },

    occupation: {
      type: String,
      trim: true,
      default: '',
    },

    mobileNumber: {
      type: String,
      required: true,
      trim: true,
    },

    alternateMobileNumber: {
      type: String,
      trim: true,
    },

    cnic: {
      type: String,
      required: true,
      trim: true,
    },

    address: {
      type: String,
      required: true,
      trim: true,
    },

    workingAddress: {
      type: String,
      trim: true,
      default: '',
    },

    city: {
      type: String,
      default: 'Sangla Hill',
      trim: true,
    },

    email: {
      type: String,
      trim: true,
      lowercase: true,
    },

    referredBy: {
      type: String,
      trim: true,
      default: '',
    },

    notes: {
      type: String,
      trim: true,
    },

    // ==========================================
    // CUSTOMER FINGERPRINT
    // ==========================================
    fingerprintFmd: {
      type: String,
      default: null,
      select: false,
    },

    fingerprintImage: {
      type: String,
      default: null,
      select: false,
    },

    fingerprintFinger: {
      type: String,
      enum: ['left_thumb', 'left_index', 'left_middle', 'left_ring', 'left_little', 'right_thumb', 'right_index', 'right_middle', 'right_ring', 'right_little', null],
      default: null,
      select: false,
    },

    fingerprintCapturedAt: {
      type: Date,
      default: null,
      select: false,
    },

    // ==========================================
    // CUSTOMER LIVE CAMERA PHOTO
    // ==========================================
    liveImage: {
      type: String,
      default: null,
      select: false,
    },

    liveImageCapturedAt: {
      type: Date,
      default: null,
      select: false,
    },

    // ==========================================
    // GUARANTOR #1
    // ==========================================
    guarantor1: {
      name: {
        type: String,
        trim: true,
        default: '',
      },

      fatherName: {
        type: String,
        trim: true,
        default: '',
      },

      occupation: {
        type: String,
        trim: true,
        default: '',
      },

      city: {
        type: String,
        trim: true,
        default: '',
      },

      mobileNumber: {
        type: String,
        trim: true,
        default: '',
      },

      cnic: {
        type: String,
        trim: true,
        default: '',
      },

      relation: {
        type: String,
        trim: true,
        default: '',
      },

      address: {
        type: String,
        trim: true,
        default: '',
      },

      workingAddress: {
        type: String,
        trim: true,
        default: '',
      },

      addedAt: {
        type: Date,
        default: null,
      },

      // ==========================================
      // GUARANTOR 1 FINGERPRINT
      // ==========================================
      fingerprintFmd: {
        type: String,
        default: null,
        select: false,
      },

      fingerprintImage: {
        type: String,
        default: null,
        select: false,
      },

      fingerprintFinger: {
        type: String,
        enum: ['left_thumb', 'left_index', 'left_middle', 'left_ring', 'left_little', 'right_thumb', 'right_index', 'right_middle', 'right_ring', 'right_little', null],
        default: null,
        select: false,
      },

      fingerprintCapturedAt: {
        type: Date,
        default: null,
        select: false,
      },

      // ==========================================
      // GUARANTOR 1 LIVE CAMERA PHOTO
      // ==========================================
      liveImage: {
        type: String,
        default: null,
        select: false,
      },

      liveImageCapturedAt: {
        type: Date,
        default: null,
        select: false,
      },
    },

    // ==========================================
    // GUARANTOR #2
    // ==========================================
    guarantor2: {
      name: {
        type: String,
        trim: true,
        default: '',
      },

      fatherName: {
        type: String,
        trim: true,
        default: '',
      },

      occupation: {
        type: String,
        trim: true,
        default: '',
      },

      city: {
        type: String,
        trim: true,
        default: '',
      },

      mobileNumber: {
        type: String,
        trim: true,
        default: '',
      },

      cnic: {
        type: String,
        trim: true,
        default: '',
      },

      relation: {
        type: String,
        trim: true,
        default: '',
      },

      address: {
        type: String,
        trim: true,
        default: '',
      },

      workingAddress: {
        type: String,
        trim: true,
        default: '',
      },

      addedAt: {
        type: Date,
        default: null,
      },

      // ==========================================
      // GUARANTOR 2 FINGERPRINT
      // ==========================================
      fingerprintFmd: {
        type: String,
        default: null,
        select: false,
      },

      fingerprintImage: {
        type: String,
        default: null,
        select: false,
      },

      fingerprintFinger: {
        type: String,
        enum: ['left_thumb', 'left_index', 'left_middle', 'left_ring', 'left_little', 'right_thumb', 'right_index', 'right_middle', 'right_ring', 'right_little', null],
        default: null,
        select: false,
      },

      fingerprintCapturedAt: {
        type: Date,
        default: null,
        select: false,
      },

      // ==========================================
      // GUARANTOR 2 LIVE CAMERA PHOTO
      // ==========================================
      liveImage: {
        type: String,
        default: null,
        select: false,
      },

      liveImageCapturedAt: {
        type: Date,
        default: null,
        select: false,
      },
    },
  },

  {
    timestamps: true,
  }
);

// Fast customer list and CNIC/mobile lookup per shop.
customerSchema.index({ shopId: 1, createdAt: -1 });
customerSchema.index({ shopId: 1, mobileNumber: 1 });

// ==========================================
// INDEXES
// ==========================================

customerSchema.index(
  { shopId: 1, customerId: 1 },
  { unique: true }
);

customerSchema.index(
  { shopId: 1, cnic: 1 },
  { unique: true }
);

module.exports = mongoose.model(
  'Customer',
  customerSchema
);

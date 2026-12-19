const mongoose = require('mongoose');

// The only reasons a check can fail (DATA_MODEL.md 3.3). Exported because an
// incident's `cause` is the error of the check that opened it.
const CHECK_ERRORS = [
  'TIMEOUT',
  'DNS_FAILURE',
  'CONNECTION_REFUSED',
  'TLS_ERROR',
  'UNEXPECTED_STATUS',
  'UNSAFE_URL',
  'UNKNOWN_ERROR',
];

// Checks only need to live as long as the oldest window the app shows (7 days).
const CHECK_TTL_SECONDS = 7 * 24 * 60 * 60;

const checkSchema = new mongoose.Schema(
  {
    monitorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Monitor',
      required: true,
    },
    result: {
      type: String,
      required: true,
      enum: ['up', 'down'],
    },
    statusCode: {
      type: Number,
      default: null,
    },
    responseTimeMs: {
      type: Number,
      default: null,
    },
    error: {
      type: String,
      // null is listed so a successful check (no error) still passes the enum.
      enum: [...CHECK_ERRORS, null],
      default: null,
    },
    checkedAt: {
      type: Date,
      required: true,
    },
  },
  {
    // checkedAt already records the time and checks are never updated.
    timestamps: false,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        ret.monitorId = ret.monitorId.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  }
);

checkSchema.index({ monitorId: 1, checkedAt: -1 });
// TTL indexes must be on a single date field, so this cannot be merged into
// the compound index above.
checkSchema.index({ checkedAt: 1 }, { expireAfterSeconds: CHECK_TTL_SECONDS });

const Check = mongoose.model('Check', checkSchema);

module.exports = { Check, CHECK_ERRORS, CHECK_TTL_SECONDS };

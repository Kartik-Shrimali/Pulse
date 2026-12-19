const mongoose = require('mongoose');

const INTERVAL_MINUTES = [1, 5, 10];
const MAX_URL_LENGTH = 2048;

// Backstop only, like the User email regex: Zod validates the URL format and
// utils/urlSafety.js checks where it points (that needs a DNS lookup, which a
// schema validator cannot do). This just stops a non-http URL being stored.
function isHttpUrl(value) {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

function isNullOrStatusCode(value) {
  return value === null || (Number.isInteger(value) && value >= 100 && value <= 599);
}

const monitorSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 50,
    },
    url: {
      type: String,
      required: true,
      maxlength: MAX_URL_LENGTH,
      validate: { validator: isHttpUrl, message: 'URL must be http or https' },
    },
    intervalMinutes: {
      type: Number,
      required: true,
      default: 5,
      enum: INTERVAL_MINUTES,
    },
    timeoutSeconds: {
      type: Number,
      required: true,
      default: 10,
      min: 1,
      max: 30,
      validate: { validator: Number.isInteger, message: 'Timeout must be a whole number' },
    },
    // null means "any status from 200 to 399 counts as up".
    expectedStatusCode: {
      type: Number,
      default: null,
      validate: {
        validator: isNullOrStatusCode,
        message: 'Expected status code must be null or a whole number from 100 to 599',
      },
    },
    // Kept separate from `status` so the checker query stays a simple
    // `isPaused: false` and the last known status survives a pause.
    isPaused: {
      type: Boolean,
      required: true,
      default: false,
    },
    status: {
      type: String,
      required: true,
      default: 'pending',
      enum: ['pending', 'up', 'down'],
    },
    consecutiveFailures: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    lastCheckedAt: {
      type: Date,
      default: null,
    },
    lastResponseTimeMs: {
      type: Number,
      default: null,
    },
    // A function, not a value, so each new monitor gets the time it was
    // created rather than the time this file was loaded.
    nextCheckAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        // The owner is always the logged-in user, so there is no reason to send it.
        delete ret.userId;
        return ret;
      },
    },
  }
);

// Dashboard: a user's monitors, newest first.
monitorSchema.index({ userId: 1, createdAt: -1 });
// Checker: due monitors (isPaused false, nextCheckAt <= now) every 30 seconds.
monitorSchema.index({ isPaused: 1, nextCheckAt: 1 });

const Monitor = mongoose.model('Monitor', monitorSchema);

module.exports = { Monitor, INTERVAL_MINUTES, MAX_URL_LENGTH };

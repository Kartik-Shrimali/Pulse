const mongoose = require('mongoose');
const { CHECK_ERRORS } = require('./Check');

const incidentSchema = new mongoose.Schema(
  {
    monitorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Monitor',
      required: true,
    },
    status: {
      type: String,
      required: true,
      enum: ['open', 'resolved'],
    },
    // The first failed check in the run, not the second one that opened the
    // incident, so the duration matches when the service really went down.
    startedAt: {
      type: Date,
      required: true,
    },
    resolvedAt: {
      type: Date,
      default: null,
    },
    durationSeconds: {
      type: Number,
      default: null,
      min: 0,
    },
    cause: {
      type: String,
      required: true,
      enum: CHECK_ERRORS,
    },
    resolution: {
      type: String,
      enum: ['recovered', 'paused', 'url_changed', null],
      default: null,
    },
  },
  {
    timestamps: true,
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

incidentSchema.index({ monitorId: 1, startedAt: -1 });
// At most one open incident per monitor, enforced by MongoDB itself, so even a
// checker bug or two overlapping checks cannot open a second one. Resolved
// incidents are outside the filter, so any number of them is allowed.
incidentSchema.index(
  { monitorId: 1 },
  { unique: true, partialFilterExpression: { status: 'open' } }
);

const Incident = mongoose.model('Incident', incidentSchema);

module.exports = { Incident };

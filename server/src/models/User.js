const mongoose = require('mongoose');

// Deliberately loose: Zod rejects bad emails before they reach the model
// (task 2.2). This is a backstop so nothing obviously broken is ever stored.
const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 50,
    },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      match: EMAIL_FORMAT,
    },
    passwordHash: {
      type: String,
      required: true,
      // Kept out of normal queries; login must ask for it with .select('+passwordHash').
      select: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        // Second layer of protection: a document loaded with the hash
        // (for example during login) still never sends it to the client.
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

userSchema.index({ email: 1 }, { unique: true });

const User = mongoose.model('User', userSchema);

module.exports = { User };

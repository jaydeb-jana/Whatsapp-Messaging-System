const mongoose = require('mongoose');

const whatsAppAuthStateSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: true,
      index: true
    },
    keyId: {
      type: String,
      required: true,
      index: true
    },
    data: {
      type: String, // Stringified JSON using BufferJSON.replacer
      required: true
    },
    updatedAt: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

whatsAppAuthStateSchema.index({ sessionId: 1, keyId: 1 }, { unique: true });

module.exports = mongoose.model('WhatsAppAuthState', whatsAppAuthStateSchema);

const mongoose = require('mongoose');
const AppSetting = require('../models/AppSetting');
const logger = require('../utils/logger');

const RANDOM_SEND_KEY = 'random_send_enabled';
let cachedRandomSend = false;

async function getRandomSendEnabled() {
  try {
    if (mongoose.connection.readyState === 1) {
      const doc = await AppSetting.findOne({ key: RANDOM_SEND_KEY }).lean();
      if (doc && typeof doc.value === 'boolean') {
        cachedRandomSend = doc.value;
        return cachedRandomSend;
      }
    }
  } catch (err) {
    logger.warn('Failed to read random_send_enabled from MongoDB:', err.message);
  }
  return cachedRandomSend;
}

async function setRandomSendEnabled(enabled) {
  const boolVal = Boolean(enabled);
  cachedRandomSend = boolVal;
  try {
    if (mongoose.connection.readyState === 1) {
      await AppSetting.findOneAndUpdate(
        { key: RANDOM_SEND_KEY },
        { $set: { value: boolVal } },
        { upsert: true, returnDocument: 'after' }
      );
    }
  } catch (err) {
    logger.error('Failed to persist random_send_enabled to MongoDB:', err.message);
  }
  return boolVal;
}

module.exports = {
  getRandomSendEnabled,
  setRandomSendEnabled
};

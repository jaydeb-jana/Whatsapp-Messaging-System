const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { BufferJSON, initAuthCreds, proto } = require('@whiskeysockets/baileys');
const WhatsAppAuthState = require('../../models/WhatsAppAuthState');
const { getSessionPath, clearSession, hasExistingSession } = require('./sessionStore');
const logger = require('../../utils/logger');

const fixFileName = (file) => file?.replace(/\//g, '__')?.replace(/:/g, '-');

/**
 * Custom Baileys authentication state backed by MongoDB database with local disk cache mirror.
 * Keeps sessions completely secure and persistent across system reboots, server restarts,
 * and prolonged periods of server downtime (weeks or months).
 */
async function useMongoAuthState(sessionId = 'account_1') {
  const folder = getSessionPath(sessionId);

  // Helper to read data from MongoDB or local disk fallback
  const readData = async (file) => {
    const keyId = fixFileName(file);
    try {
      // 1. Check MongoDB first if connected
      if (mongoose.connection.readyState === 1) {
        const doc = await WhatsAppAuthState.findOne({ sessionId, keyId });
        if (doc && doc.data) {
          return JSON.parse(doc.data, BufferJSON.reviver);
        }
      }

      // 2. Fallback to local disk file if present
      const filePath = path.join(folder, keyId);
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const data = JSON.parse(raw, BufferJSON.reviver);
        // Sync to MongoDB if connected
        if (mongoose.connection.readyState === 1 && data) {
          WhatsAppAuthState.updateOne(
            { sessionId, keyId },
            { $set: { data: raw, updatedAt: new Date() } },
            { upsert: true }
          ).catch(() => {});
        }
        return data;
      }
    } catch (err) {
      logger.warn(`[${sessionId}] Error reading auth key ${keyId}:`, err.message);
    }
    return null;
  };

  // Helper to write data strictly to MongoDB first (primary source of truth)
  const writeData = async (data, file) => {
    const keyId = fixFileName(file);
    const raw = JSON.stringify(data, BufferJSON.replacer);

    // 1. Persist directly to MongoDB database (awaited)
    if (mongoose.connection.readyState === 1) {
      try {
        await WhatsAppAuthState.updateOne(
          { sessionId, keyId },
          { $set: { data: raw, updatedAt: new Date() } },
          { upsert: true }
        );
        return;
      } catch (dbErr) {
        logger.error(`[${sessionId}] Failed to persist auth key ${keyId} to MongoDB:`, dbErr.message);
        throw dbErr;
      }
    }

    // 2. Fallback only when MongoDB is temporarily disconnected
    try {
      const filePath = path.join(folder, keyId);
      fs.writeFileSync(filePath, raw, 'utf-8');
    } catch (fsErr) {
      logger.warn(`[${sessionId}] Failed to write fallback cache for ${keyId}:`, fsErr.message);
    }
  };

  // Helper to remove data from MongoDB (primary) and any legacy local file
  const removeData = async (file) => {
    const keyId = fixFileName(file);

    try {
      if (mongoose.connection.readyState === 1) {
        await WhatsAppAuthState.deleteOne({ sessionId, keyId });
      }
    } catch (e) {}

    try {
      const filePath = path.join(folder, keyId);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (e) {}
  };

  // Initialize or restore creds
  const creds = (await readData('creds.json')) || initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const data = {};
          await Promise.all(
            ids.map(async (id) => {
              let value = await readData(`${type}-${id}.json`);
              if (type === 'app-state-sync-key' && value) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value);
              }
              data[id] = value;
            })
          );
          return data;
        },
        set: async (data) => {
          const tasks = [];
          for (const category in data) {
            for (const id in data[category]) {
              const value = data[category][id];
              const file = `${category}-${id}.json`;
              tasks.push(value ? writeData(value, file) : removeData(file));
            }
          }
          await Promise.all(tasks);
        }
      }
    },
    saveCreds: async () => {
      return writeData(creds, 'creds.json');
    }
  };
}

/**
 * Check if a session exists in either MongoDB or disk storage
 */
async function hasSavedMongoSession(sessionId) {
  try {
    if (mongoose.connection.readyState === 1) {
      const doc = await WhatsAppAuthState.findOne({ sessionId, keyId: 'creds.json' });
      if (doc && doc.data) {
        return true;
      }
    }
  } catch (err) {
    // ignore
  }
  return hasExistingSession(sessionId);
}

/**
 * Completely remove an account's auth session from both MongoDB and disk storage
 */
async function clearMongoSession(sessionId, removeDir = false) {
  let deletedCount = 0;
  try {
    if (mongoose.connection.readyState === 1) {
      const result = await WhatsAppAuthState.deleteMany({ sessionId });
      deletedCount = result?.deletedCount || 0;
      logger.info(`[${sessionId}] Cleared ${deletedCount} WhatsApp auth records from MongoDB.`);
    }
  } catch (err) {
    logger.error(`[${sessionId}] Failed to clear session from MongoDB:`, err.message);
  }
  clearSession(sessionId, removeDir);
  return { deletedCount };
}

/**
 * Restore files to disk from MongoDB if disk cache was deleted
 */
async function syncMongoToDisk(sessionId) {
  try {
    if (mongoose.connection.readyState !== 1) return false;
    const docs = await WhatsAppAuthState.find({ sessionId });
    if (!docs || docs.length === 0) return false;

    const folder = getSessionPath(sessionId);
    for (const doc of docs) {
      const filePath = path.join(folder, doc.keyId);
      if (!fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, doc.data, 'utf-8');
      }
    }
    logger.info(`[${sessionId}] Restored ${docs.length} session files from MongoDB to disk cache.`);
    return true;
  } catch (err) {
    logger.warn(`[${sessionId}] Failed to sync session from MongoDB to disk:`, err.message);
    return false;
  }
}

module.exports = {
  useMongoAuthState,
  hasSavedMongoSession,
  clearMongoSession,
  syncMongoToDisk
};

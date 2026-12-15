const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const logger = require('../utils/logger');

let memoryServer = null;

async function connectDatabase() {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/whatsapp_platform';

  const bindEvents = () => {
    mongoose.connection.on('connected', () => {
      logger.success(`MongoDB connected successfully to ${mongoose.connection.host}:${mongoose.connection.port}/${mongoose.connection.name}`);
    });

    mongoose.connection.on('error', (err) => {
      logger.error('MongoDB runtime error:', err.message);
    });

    mongoose.connection.on('disconnected', () => {
      logger.warn('MongoDB connection lost/closed');
    });
  };

  try {
    logger.info(`Attempting to connect to MongoDB at ${uri}...`);
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 2000,
      connectTimeoutMS: 2000
    });
    bindEvents();
    return mongoose.connection;
  } catch (err) {
    logger.warn(`External MongoDB not reachable (${err.message}).`);

    if (process.env.USE_MEMORY_DB_FALLBACK !== 'false') {
      try {
        const isTestEnv = process.env.NODE_ENV === 'test' || (process.argv[1] && /[\\/]test[\\/]/i.test(process.argv[1]));
        const storageDir = path.resolve(
          process.env.MONGODB_STORAGE_PATH ||
          (isTestEnv ? './storage/test-mongodb-data' : './storage/mongodb-data')
        );

        if (!fs.existsSync(storageDir)) {
          fs.mkdirSync(storageDir, { recursive: true });
        }

        // Clean stale lock file if leftover from sudden computer shutdown / reset
        const lockFile = path.join(storageDir, 'mongod.lock');
        try {
          if (fs.existsSync(lockFile)) {
            const pidContent = fs.readFileSync(lockFile, 'utf8').trim();
            let pidAlive = false;
            if (pidContent && /^\d+$/.test(pidContent)) {
              try {
                process.kill(parseInt(pidContent, 10), 0);
                pidAlive = true;
              } catch (e) {
                pidAlive = false;
              }
            }
            if (!pidAlive) {
              fs.unlinkSync(lockFile);
              logger.info('Cleaned stale mongod.lock file from previous unclean shutdown.');
            }
          }
        } catch (lockErr) {
          // On Windows, unlinkSync throws EBUSY if an active mongod still holds the lock
        }

        logger.info(`Starting persistent embedded MongoDB with WiredTiger storage at ${storageDir}...`);
        const { MongoMemoryServer } = require('mongodb-memory-server');
        memoryServer = await MongoMemoryServer.create({
          instance: {
            dbPath: storageDir,
            storageEngine: 'wiredTiger',
            dbName: 'whatsapp_platform',
            launchTimeout: 30000
          }
        });
        const memoryUri = memoryServer.getUri();
        logger.info(`Persistent Embedded MongoDB running at: ${memoryUri}`);

        await mongoose.connect(memoryUri);
        bindEvents();
        logger.success('Connected to persistent embedded MongoDB database successfully.');
        return mongoose.connection;
      } catch (memErr) {
        logger.error('Failed to start embedded MongoDB instance:', memErr);
        throw memErr;
      }
    } else {
      throw err;
    }
  }
}

async function disconnectDatabase() {
  try {
    await mongoose.disconnect();
    if (memoryServer) {
      await memoryServer.stop();
      logger.info('Embedded MongoDB server stopped.');
      memoryServer = null;
    }
  } catch (err) {
    logger.error('Error disconnecting database:', err);
  }
}

module.exports = {
  connectDatabase,
  disconnectDatabase
};

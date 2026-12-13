const mongoose = require('mongoose');

// Reuse a single Mongoose connection across warm Vercel serverless invocations
// while preserving the shared pool behavior for local `server.js` runs.
const cache = global.__mongooseCache || (global.__mongooseCache = {
  conn: null,
  promise: null,
  listenersAttached: false,
});

const attachConnectionListeners = () => {
  if (cache.listenersAttached) {
    return;
  }
  cache.listenersAttached = true;

  mongoose.connection.on('error', (err) => {
    console.error(`[MongoDB] Connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    cache.conn = null;
    cache.promise = null;
    console.warn('[MongoDB] Disconnected from Atlas.');
  });
};

/**
 * Connects to MongoDB Atlas using MONGO_URI from environment variables.
 * Uses a global connection cache so serverless invocations reuse warm pools
 * without opening duplicate connections.
 */
const connectDB = async () => {
  if (cache.conn && mongoose.connection.readyState === 1) {
    return cache.conn;
  }

  const uri = process.env.MONGO_URI;
  if (!uri) {
    throw new Error('MONGO_URI is not defined in environment variables.');
  }

  attachConnectionListeners();

  if (!cache.promise) {
    const isServerless = Boolean(process.env.VERCEL);

    // - bufferCommands: false avoids hanging queries when Atlas is unreachable
    // - serverSelectionTimeoutMS: fail fast (5s) if Atlas primary is unreachable
    // - socketTimeoutMS: bound hanging operations (30s)
    // - maxPoolSize: smaller per-instance pool on serverless (5) vs local long-lived server (20)
    cache.promise = mongoose
      .connect(uri, {
        bufferCommands: false,
        serverSelectionTimeoutMS: 5000,
        socketTimeoutMS: 30000,
        maxPoolSize: isServerless ? 5 : 20,
      })
      .then((conn) => {
        console.log(
          `[MongoDB] Connected to Atlas host: ${conn.connection.host} (db: ${conn.connection.name})`
        );
        return conn;
      })
      .catch((err) => {
        cache.promise = null;
        cache.conn = null;
        throw err;
      });
  }

  cache.conn = await cache.promise;
  return cache.conn;
};

module.exports = connectDB;

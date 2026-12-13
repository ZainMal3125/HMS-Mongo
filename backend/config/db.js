const mongoose = require('mongoose');

/**
 * Connects to MongoDB Atlas using MONGO_URI from environment variables.
 * Uses a single shared connection pool across the Express server lifecycle.
 */
const connectDB = async () => {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    throw new Error('MONGO_URI is not defined in environment variables.');
  }

  // Tuned for a long-running Express OLTP API on Atlas:
  // - serverSelectionTimeoutMS: fail fast (5s) if Atlas primary is unreachable
  // - socketTimeoutMS: bound hanging operations (30s)
  // - maxPoolSize: 20 concurrent operations per Node process (async I/O)
  const conn = await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 30000,
    maxPoolSize: 20,
  });

  mongoose.connection.on('error', (err) => {
    console.error(`[MongoDB] Connection error: ${err.message}`);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected from Atlas.');
  });

  console.log(`[MongoDB] Connected to Atlas host: ${conn.connection.host} (db: ${conn.connection.name})`);
  return conn;
};

module.exports = connectDB;

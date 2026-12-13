const app = require('../app');
const connectDB = require('../config/db');

/**
 * Vercel Serverless Function handler for the Express API.
 * Ensures the cached MongoDB Atlas connection is ready before routing requests.
 */
module.exports = async (req, res) => {
  if (req.method === 'OPTIONS') {
    return app(req, res);
  }

  try {
    await connectDB();
  } catch (err) {
    console.error('[Serverless] Database connection error:', err.message);
    return res.status(500).json({
      success: false,
      message: 'Database connection failed.',
    });
  }

  return app(req, res);
};

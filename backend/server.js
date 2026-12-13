require('dotenv').config();

const app = require('./app');
const connectDB = require('./config/db');

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is not defined in environment variables.');
  }

  await connectDB();

  const server = app.listen(PORT, () => {
    console.log(`[Server] HMS API running in ${process.env.NODE_ENV || 'development'} mode on port ${PORT}`);
  });

  // Handle unhandled promise rejections gracefully
  process.on('unhandledRejection', (err) => {
    console.error('[Server] Unhandled Rejection:', err.message);
    server.close(() => process.exit(1));
  });

  process.on('SIGINT', () => {
    console.log('[Server] SIGINT received. Shutting down gracefully...');
    server.close(() => process.exit(0));
  });
};

startServer().catch((err) => {
  console.error('[Startup Error]', err.message);
  process.exit(1);
});
